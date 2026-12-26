// The Foodienod web UI as an Effect UI component.
// State lives in a Schema Model. Updates are pure. Side effects run as Commands.
import { Effect, Queue, Schema, Stream } from "effect";
import { Command, Subscription } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import {
  cleanText,
  normalizeIngredient,
  parseIngredientLines,
  parseStepLines,
  pluralize,
  resolveSection,
  SECTION_IDS,
  searchDishes,
  titleCase,
  toggleId,
} from "../logic.js";
import { loadGraphFromApi, loadMatchesFromApi, searchFromApi } from "./api";
import {
  allDishes,
  findDish,
  getCatalogItem,
  ingredientFromKey,
  KEYS,
  LIMITS,
  mergeDatabaseDish,
  newId,
  offers,
  THEMES,
  writeStorage,
  type DbIngredient,
  type Dish,
  type FeedItem,
  type GraphEdge,
  type GraphNode,
  type IngredientRow,
  type Layout,
  type Match,
  type PanelDrag,
  type SourceMeta,
} from "./data";
import { allFeedItems, getMatchState, picksKey, withLayout } from "./derive";
import { initialModel, Model, Msg } from "./model";
import type { AppModel } from "./model";
import { view } from "./view";

// ---------------------------------------------------------------------------
// Commands: all side effects as Effect values
// ---------------------------------------------------------------------------

// The URL hash, for browser back and forward between the section tabs.
const hashSubscription = Subscription.make("foodienod:hash", ["hashchange", "popstate"], () =>
  Stream.callback<Msg>((queue) => {
    const emit = () => {
      Queue.offerUnsafe(queue, Msg.HashChanged({ hash: window.location.hash }));
    };
    return Effect.acquireRelease(
      Effect.sync(() => {
        window.addEventListener("hashchange", emit);
        window.addEventListener("popstate", emit);
      }),
      () =>
        Effect.sync(() => {
          window.removeEventListener("hashchange", emit);
          window.removeEventListener("popstate", emit);
        }),
    );
  }),
);

const LoadGraph = Command.make("LoadGraph", {}, () =>
  loadGraphFromApi().pipe(Effect.map((result) => Msg.GraphLoaded({ result }))),
);

const FetchMatches = Command.make("FetchMatches", { args: { keys: Schema.String } }, ({ keys }) =>
  loadMatchesFromApi(keys.split("|").filter(Boolean)).pipe(
    Effect.map((rows) => Msg.MatchesLoaded({ key: keys, rows })),
  ),
);

const RunSearch = Command.make("RunSearch", { args: { query: Schema.String } }, ({ query }) =>
  searchFromApi(query).pipe(Effect.map((results) => Msg.SearchLoaded({ query, results }))),
);

const CopyCodeCommand = Command.make(
  "CopyCode",
  { args: { code: Schema.String, offerId: Schema.String } },
  ({ code, offerId }) => Effect.promise(() => copyText(code)).pipe(Effect.map((ok) => Msg.CopyCompleted({ code, offerId, ok }))),
);

const ResetCopy = Command.make(
  "ResetCopy",
  { args: { code: Schema.String, offerId: Schema.String } },
  ({ code, offerId }) => Effect.sleep("1800 millis").pipe(Effect.as(Msg.CopyReset({ code, offerId }))),
);

const ClearClickSuppressCommand = Command.make("ClearClickSuppress", {}, () =>
  Effect.sleep("160 millis").pipe(Effect.as(Msg.ClearClickSuppress())),
);

const FocusField = Command.make("FocusField", { args: { id: Schema.String } }, ({ id }) =>
  Effect.sync(() => {
    const node = document.getElementById(id) as HTMLElement | null;
    if (node && typeof node.focus === "function") node.focus({ preventScroll: true });
    return Msg.Noop();
  }),
);

const FocusFieldLater = Command.make("FocusFieldLater", { args: { id: Schema.String } }, ({ id }) =>
  Effect.sleep("60 millis").pipe(
    Effect.andThen(
      Effect.sync(() => {
        const node = document.getElementById(id) as HTMLElement | null;
        if (node && typeof node.focus === "function") node.focus({ preventScroll: true });
        return Msg.Noop();
      }),
    ),
  ),
);

const FocusSearch = Command.make("FocusSearch", { args: { scroll: Schema.Boolean } }, ({ scroll }) =>
  Effect.sync(() => {
    const node = document.getElementById("dish-search") as HTMLInputElement | null;
    if (node) {
      if (scroll) {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      }
      node.focus({ preventScroll: true });
    }
    return Msg.Noop();
  }),
);

const ShowSection = Command.make(
  "ShowSection",
  { args: { section: Schema.String, scroll: Schema.Boolean, focusTab: Schema.Boolean, push: Schema.Boolean } },
  ({ section, scroll, focusTab, push }) =>
    Effect.sync(() => {
      if (push) {
        const hash = `#${section}`;
        if (window.location.hash !== hash) {
          try {
            window.history.pushState(null, "", hash);
          } catch {
            window.location.hash = hash;
          }
        }
      }
      if (focusTab) {
        const tab = document.getElementById(`tab-${section}`) as HTMLElement | null;
        if (tab && typeof tab.focus === "function") tab.focus({ preventScroll: true });
      }
      if (scroll) {
        const panel = document.getElementById(section);
        if (panel) {
          const header = document.querySelector(".site-header") as HTMLElement | null;
          const offset = (header?.offsetHeight ?? 0) + 8;
          const top = panel.getBoundingClientRect().top + window.scrollY - offset;
          window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
        }
      }
      return Msg.Noop();
    }),
);

const FocusFeedCard = Command.make("FocusFeedCard", { args: { id: Schema.String } }, ({ id }) =>
  Effect.sleep("60 millis").pipe(
    Effect.andThen(
      Effect.sync(() => {
        const card = document.querySelector(`[data-feed-id="${CSS.escape(id)}"]`) as HTMLElement | null;
        if (card) {
          card.focus({ preventScroll: true });
          const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
          card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
        }
        return Msg.Noop();
      }),
    ),
  ),
);

const MoveSearchResultFocus = Command.make("MoveSearchResultFocus", { args: { step: Schema.Number } }, ({ step }) =>
  Effect.sync(() => {
    const buttons = Array.from(document.querySelectorAll<HTMLElement>(".search-result"));
    if (!buttons.length) return Msg.Noop();
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const next = ((index < 0 ? 0 : index) + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
    return Msg.Noop();
  }),
);

function measurePanel() {
  const panel = document.getElementById("selected-dishes") as HTMLElement | null;
  const host = panel?.offsetParent as HTMLElement | null;
  if (!panel || !host || panel.hidden) return null;
  const panelRect = panel.getBoundingClientRect();
  const hostRect = host.getBoundingClientRect();
  return {
    left: Math.round(panelRect.left - hostRect.left),
    top: Math.round(panelRect.top - hostRect.top),
    hostW: host.clientWidth,
    hostH: host.clientHeight,
    panelW: panel.offsetWidth,
    panelH: panel.offsetHeight,
  };
}

const MeasurePanelDrag = Command.make(
  "MeasurePanelDrag",
  { args: { pointerId: Schema.Number, x: Schema.Number, y: Schema.Number } },
  ({ pointerId, x, y }) =>
    Effect.sync(() => {
      if (window.matchMedia?.("(max-width: 760px)").matches) return Msg.Noop();
      const box = measurePanel();
      if (!box) return Msg.Noop();
      return Msg.PanelDragStarted({
        pointerId,
        startX: x,
        startY: y,
        left: box.left,
        top: box.top,
        hostW: box.hostW,
        hostH: box.hostH,
        panelW: box.panelW,
        panelH: box.panelH,
      });
    }),
);

const PanelKeyMoveCommand = Command.make("PanelKeyMove", { args: { dx: Schema.Number, dy: Schema.Number } }, ({ dx, dy }) =>
  Effect.sync(() => {
    if (window.matchMedia?.("(max-width: 760px)").matches) return Msg.Noop();
    const box = measurePanel();
    if (!box) return Msg.Noop();
    const position = clampPanel(box.left + dx, box.top + dy, box.hostW, box.hostH, box.panelW, box.panelH);
    return Msg.PanelKeyMoved(position);
  }),
);

// ---------------------------------------------------------------------------
// Pure helpers and state transitions
// ---------------------------------------------------------------------------

function asApp(model: unknown): AppModel {
  return model as AppModel;
}

function clampPanel(left: number, top: number, hostW: number, hostH: number, panelW: number, panelH: number) {
  const maxLeft = Math.max(8, hostW - panelW - 8);
  const maxTop = Math.max(8, hostH - panelH - 8);
  return {
    left: Math.round(Math.min(maxLeft, Math.max(8, left))),
    top: Math.round(Math.min(maxTop, Math.max(8, top))),
  };
}

async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the older copy path.
    }
  }
  const helper = document.createElement("textarea");
  helper.value = text;
  helper.setAttribute("readonly", "");
  helper.style.position = "fixed";
  helper.style.top = "-1000px";
  helper.style.opacity = "0";
  document.body.appendChild(helper);
  helper.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  helper.remove();
  return copied;
}

function matchAnnouncement(m: AppModel): string {
  const picks = m.picks;
  const { top } = getMatchState(m);
  if (picks.length < 2) {
    return `${pluralize(picks.length, "ingredient")} selected. Add ${2 - picks.length} more to see a dish.`;
  }
  if (top) return `${top.dish.name} matches your ingredients.`;
  return `No recipe uses all ${picks.length} ingredients yet.`;
}

function withMatchAnnouncement(m: AppModel): AppModel {
  return { ...m, announcement: matchAnnouncement(m) };
}

function togglePick(m: AppModel, key: string): AppModel {
  const index = m.picks.findIndex((item) => item.key === key);
  let picks;
  if (index >= 0) {
    picks = m.picks.filter((_, i) => i !== index);
  } else {
    const ingredient = ingredientFromKey(key, m.dbIngredients);
    if (!ingredient || m.picks.some((item) => item.key === ingredient.key)) return m;
    picks = [...m.picks, ingredient];
  }
  return withMatchAnnouncement({ ...m, picks, ingredientError: "" });
}

function applyPairing(m: AppModel, rawKeys: string): AppModel {
  const keys = rawKeys.split("|").filter(Boolean);
  const picks = keys
    .map((key) => ingredientFromKey(key, m.dbIngredients))
    .filter((item): item is NonNullable<typeof item> => item !== null);
  return withMatchAnnouncement({ ...m, picks, ingredientError: "" });
}

function applyCustomIngredient(m: AppModel): AppModel {
  const text = cleanText(m.customIngredient, 24) as string;
  if (!text) return { ...m, ingredientError: "Type an ingredient first." };
  const key = normalizeIngredient(text) as string;
  if (!key) return { ...m, ingredientError: "Use letters or numbers for the ingredient name." };
  if (m.picks.some((item) => item.key === key)) {
    return { ...m, ingredientError: `${titleCase(text)} is already on the map.` };
  }
  const ingredient = ingredientFromKey(key, m.dbIngredients);
  if (!ingredient) return { ...m, ingredientError: "Use letters or numbers for the ingredient name." };
  const name = getCatalogItem(key, m.dbIngredients)?.name ?? (titleCase(text) as string);
  const next = { ...m, picks: [...m.picks, { ...ingredient, name }], customIngredient: "", ingredientError: "" };
  return withMatchAnnouncement(next);
}

function applyDishToggle(m: AppModel, dishId: string): AppModel {
  const dish = findDish(m, m.searchDishes, dishId);
  if (!dish) return m;
  const search = { ...m.search, open: false, selectFirst: false };
  if (m.selectedDishIds.includes(dish.id)) {
    return {
      ...m,
      selectedDishIds: m.selectedDishIds.filter((id) => id !== dish.id),
      expandedDishIds: m.expandedDishIds.filter((id) => id !== dish.id),
      search,
      announcement: `${dish.name} removed from selected dishes.`,
    };
  }
  const addToGraph =
    m.source === "database" &&
    !m.dbDishes.some((item) => item.id === dish.id) &&
    !m.extraDishes.some((item) => item.id === dish.id);
  const next: AppModel = {
    ...m,
    selectedDishIds: [...m.selectedDishIds, dish.id],
    extraDishes: addToGraph ? [...m.extraDishes, dish] : m.extraDishes,
    search,
    announcement: `${dish.name} selected and highlighted. Use Show details in the selected dishes window to view its recipe.`,
  };
  return withLayout(next);
}

function applyMatchesLoaded(m: AppModel, key: string, rows: unknown): AppModel {
  if (key !== picksKey(m.picks)) return m;
  if (rows === null) return { ...m, matches: null };
  const results: Match[] = [];
  const searchDishes = [...m.searchDishes];
  for (const row of rows as Array<{ dish?: unknown; missing?: unknown }>) {
    const dish = mergeDatabaseDish(row?.dish, results.length);
    if (!dish) continue;
    if (!searchDishes.some((item: Dish) => item.id === dish.id)) searchDishes.push(dish);
    results.push({
      dish,
      matched: [],
      missing: Array.isArray(row.missing) ? (row.missing as IngredientRow[]) : [],
    });
  }
  const next: AppModel = { ...m, searchDishes, matches: { key, results } };
  return withMatchAnnouncement(next);
}

function applySearchRefresh(
  m: AppModel,
  rawValue: string,
): { model: AppModel; command: ReturnType<typeof RunSearch.make> | null } {
  const query = cleanText(rawValue, 80) as string;
  const base: AppModel = { ...m, query: rawValue };
  if (!query) {
    return { model: { ...base, search: { query: "", open: false, results: [], selectFirst: false } }, command: null };
  }
  if (m.source !== "database") {
    const results = (searchDishes(allDishes(m), query) as Dish[]).slice(0, 6);
    return { model: { ...base, search: { query, open: true, results, selectFirst: false } }, command: null };
  }
  return {
    model: { ...base, search: { query: m.search.query, open: false, results: [], selectFirst: false } },
    command: RunSearch.make({ query }),
  };
}

function applySearchLoaded(m: AppModel, query: string, rawResults: unknown): AppModel {
  const currentQuery = cleanText(m.query, 80) as string;
  if (query !== currentQuery) return m;
  const searchDishesNext = [...m.searchDishes];
  let results: Dish[];
  if (rawResults === null) {
    // All boards failed: fall back to the dishes this browser knows.
    results = (searchDishes(allDishes(m), query) as Dish[]).slice(0, 6);
  } else {
    const merged: Dish[] = [];
    const seen = new Set<string>();
    for (const dish of searchDishes(m.localRecipes, query) as Dish[]) {
      if (merged.length >= 6) break;
      seen.add(dish.id);
      merged.push(dish);
    }
    for (const dish of rawResults as Dish[]) {
      if (!dish || typeof dish.id !== "string") continue;
      if (!searchDishesNext.some((item: Dish) => item.id === dish.id)) searchDishesNext.push(dish);
      if (merged.length >= 6 || seen.has(dish.id)) continue;
      seen.add(dish.id);
      merged.push(dish);
    }
    results = merged;
  }
  const selectedFirst = m.search.selectFirst;
  const next: AppModel = {
    ...m,
    searchDishes: searchDishesNext,
    search: { query, open: true, results, selectFirst: false },
  };
  if (selectedFirst) {
    const first = results[0];
    if (first) return applyDishToggle(next, first.id);
    return { ...next, announcement: "No dish matches that search." };
  }
  return next;
}

function applyPostError(m: AppModel, message: string, field: string): AppModel {
  return { ...m, postError: message, postErrorField: field };
}

function applySubmitError(m: AppModel, message: string, field: string): AppModel {
  return { ...m, submitError: message, submitErrorField: field };
}

const EMPTY_SUBMIT = { name: "", author: "", country: "", origin: "", story: "", ingredients: "", steps: "" };

function applyRecipeSubmit(m: AppModel): { model: AppModel; focusFieldId: string | null; feedId: string | null } {
  const name = cleanText(m.submit.name, 60) as string;
  const country = cleanText(m.submit.country, 40) as string;
  const origin = cleanText(m.submit.origin, 60) as string;
  const story = cleanText(m.submit.story, 360) as string;
  const author = (cleanText(m.submit.author, LIMITS.name) as string) || "A Foodienod cook";
  const ingredients = parseIngredientLines(m.submit.ingredients) as IngredientRow[];
  const steps = parseStepLines(m.submit.steps) as string[];
  if (!name) return { model: applySubmitError(m, "Add a dish name.", "name"), focusFieldId: "submit-name", feedId: null };
  if (!country)
    return {
      model: applySubmitError(m, "Add the country the dish comes from.", "country"),
      focusFieldId: "submit-country",
      feedId: null,
    };
  if (!story)
    return {
      model: applySubmitError(m, "Tell us the story behind the dish.", "story"),
      focusFieldId: "submit-story",
      feedId: null,
    };
  if (ingredients.length < 2)
    return {
      model: applySubmitError(m, "List at least two ingredients, one per line.", "ingredients"),
      focusFieldId: "submit-ingredients",
      feedId: null,
    };
  if (steps.length < 3)
    return {
      model: applySubmitError(m, "Add at least three steps, one per line.", "steps"),
      focusFieldId: "submit-steps",
      feedId: null,
    };

  const recipeId = newId("recipe");
  const recipe: Dish = {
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
  const localRecipes = [recipe, ...m.localRecipes].slice(0, LIMITS.localRecipes);
  writeStorage(KEYS.localRecipes, localRecipes);

  const feedId = newId("feed");
  const feedPost: FeedItem = {
    id: feedId,
    kind: "foodie",
    author,
    role: "Foodie · New recipe",
    avatar: "🍲",
    theme: "berry",
    dishId: recipeId,
    place: "Community recipe",
    note: cleanText(`Shared a new recipe from ${country}: ${name}. ${story}`, LIMITS.note) as string,
    tags: ["New recipe"],
    likes: 0,
    time: "Shared in this browser",
    isNew: true,
    local: true,
    recipePost: true,
  };
  const localFeed = [feedPost, ...m.localFeed].slice(0, LIMITS.localFeed);
  writeStorage(KEYS.localFeed, localFeed);

  const next = withLayout({
    ...m,
    localRecipes,
    localFeed,
    feedTab: "new",
    submit: { open: false, ...EMPTY_SUBMIT },
    submitError: "",
    submitErrorField: "",
    section: "community",
    announcement: `${name} was added. It is now in the New feed, search, and ingredient studio.`,
  });
  return { model: next, focusFieldId: null, feedId };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const App = Html.component({
  name: "FoodienodApp",
  model: Model,
  message: Msg,
}).make({
  init: ($) =>
    $.set(withLayout(initialModel()) as unknown as typeof Model.Type).run(LoadGraph.make()),
  update: {
    Noop: ($) => $.model,

    StageResized: ($, { width, height }) => {
      const m = asApp($.model);
      const nextW = Math.round(width) || 1200;
      const nextH = Math.round(height) || 720;
      if (nextW === m.stage.width && nextH === m.stage.height) return $.model;
      return $.set(withLayout({ ...m, stage: { width: nextW, height: nextH } }));
    },

    GraphLoaded: ($, { result }) => {
      const m = asApp($.model);
      const loaded = result as {
        dishes: Dish[];
        ingredients: DbIngredient[];
        graph: { nodes: GraphNode[]; edges: GraphEdge[] };
        meta: SourceMeta | null;
      } | null;
      if (loaded) {
        const next: AppModel = {
          ...m,
          source: "database",
          sourceMeta: loaded.meta,
          dbDishes: loaded.dishes,
          dbIngredients: loaded.ingredients,
          dbGraph: loaded.graph,
          matches: null,
        };
        return $.set(withLayout(next));
      }
      const offline: AppModel = {
        ...m,
        source: "offline",
        sourceMeta: null,
        dbDishes: [],
        dbIngredients: [],
        dbGraph: null,
        searchDishes: [],
        extraDishes: [],
        matches: null,
      };
      return $.set(withLayout(offline));
    },

    SectionShown: ($, { section }) => {
      const m = asApp($.model);
      const next = resolveSection(`#${section}`, SECTION_IDS) as AppModel["section"];
      return $.set({ ...m, section: next }).run(
        ShowSection.make({ section: next, scroll: true, focusTab: false, push: true }),
      );
    },

    HashChanged: ($, { hash }) => {
      const m = asApp($.model);
      const next = resolveSection(hash, SECTION_IDS) as AppModel["section"];
      return $.set({ ...m, section: next }).run(
        ShowSection.make({ section: next, scroll: true, focusTab: false, push: false }),
      );
    },

    SectionTabKey: ($, { key }) => {
      const m = asApp($.model);
      const tabs: ReadonlyArray<string> = SECTION_IDS;
      const index = tabs.indexOf(m.section);
      let nextIndex: number | null = null;
      if (key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      else if (key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (key === "Home") nextIndex = 0;
      else if (key === "End") nextIndex = tabs.length - 1;
      if (nextIndex === null) return $.model;
      const next = tabs[nextIndex] as AppModel["section"];
      return $.set({ ...m, section: next }).run(
        ShowSection.make({ section: next, scroll: true, focusTab: true, push: true }),
      );
    },

    IngredientToggled: ($, { key }) => {
      const m = asApp($.model);
      const next = togglePick(m, key);
      if (next === m) return $.model;
      const step = $.set(next);
      return m.source === "database" && next.picks.length >= 2
        ? step.run(FetchMatches.make({ keys: picksKey(next.picks) }))
        : step;
    },

    PickerFilterChanged: ($, { value }) => $.evolve({ pickFilter: value }),

    CustomIngredientChanged: ($, { value }) => {
      const m = asApp($.model);
      return $.set({ ...m, customIngredient: value, ingredientError: m.ingredientError ? "" : m.ingredientError });
    },

    CustomIngredientSubmitted: ($) => {
      const m = asApp($.model);
      const next = applyCustomIngredient(m);
      if (next === m) return $.model;
      const step = $.set(next).run(FocusField.make({ id: "custom-ingredient" }));
      if (next.ingredientError) return step;
      return m.source === "database" && next.picks.length >= 2
        ? step.run(FetchMatches.make({ keys: picksKey(next.picks) }))
        : step;
    },

    PairingApplied: ($, { keys }) => {
      const m = asApp($.model);
      const next = applyPairing(m, keys);
      const step = $.set(next);
      return m.source === "database" && next.picks.length >= 2
        ? step.run(FetchMatches.make({ keys: picksKey(next.picks) }))
        : step;
    },

    MatchesLoaded: ($, { key, rows }) => {
      const m = asApp($.model);
      const next = applyMatchesLoaded(m, key, rows);
      if (next === m) return $.model;
      return $.set(next);
    },

    DishClicked: ($, { dishId }) => {
      const m = asApp($.model);
      const next = applyDishToggle(m, dishId);
      if (next === m) return $.model;
      return $.set(next);
    },

    DishDetailsToggled: ($, { dishId }) => {
      const m = asApp($.model);
      const expanded = m.expandedDishIds.includes(dishId);
      const expandedDishIds = expanded
        ? m.expandedDishIds.filter((id) => id !== dishId)
        : [...m.expandedDishIds, dishId];
      return $.set({ ...m, expandedDishIds });
    },

    ClearSelectedDishes: ($) => {
      const m = asApp($.model);
      return $.set({ ...m, selectedDishIds: [], expandedDishIds: [], announcement: "Selected dishes cleared." });
    },

    GraphNodeActivated: ($, { kind, id }) => {
      const m = asApp($.model);
      if (m.skipNextClick) return $.set({ ...m, skipNextClick: false });
      if (kind === "dish") {
        const next = applyDishToggle(m, id);
        return next === m ? $.model : $.set(next);
      }
      const next = togglePick(m, id);
      if (next === m) return $.model;
      const step = $.set(next);
      return next.source === "database" && next.picks.length >= 2
        ? step.run(FetchMatches.make({ keys: picksKey(next.picks) }))
        : step;
    },

    GraphPointerDown: ($, { nodeId, x, y, button, pointerId }) => {
      const m = asApp($.model);
      if (button !== 0 || m.drag !== null) return $.model;
      if (nodeId) {
        const node = m.layout?.nodes.find((item) => item.id === nodeId);
        if (!node) return $.model;
        return $.set({
          ...m,
          drag: { mode: "node", pointerId, nodeId, startX: x, startY: y, originX: node.x, originY: node.y, moved: false },
        });
      }
      return $.set({
        ...m,
        drag: {
          mode: "pan",
          pointerId,
          startX: x,
          startY: y,
          originX: m.view.tx,
          originY: m.view.ty,
          moved: false,
        },
      });
    },

    PointerMoved: ($, { x, y, pointerId }) => {
      const m = asApp($.model);
      const drag = m.drag;
      if (drag && drag.pointerId === pointerId) {
        const dx = x - drag.startX;
        const dy = y - drag.startY;
        const moved = drag.moved || Math.hypot(dx, dy) > 5;
        if (!moved) return $.model;
        const layout = m.layout;
        if (!layout) return $.model;
        const nextDrag = { ...drag, moved: true };
        if (drag.mode === "node") {
          const node = layout.nodes.find((item) => item.id === drag.nodeId);
          if (!node) return $.model;
          const perPixel = layout.width / (m.stage.width || 1);
          const scale = m.view.scale || 1;
          const rawX = drag.originX + (dx * perPixel) / scale;
          const rawY = drag.originY + (dy * perPixel) / scale;
          const minX = node.radius + 5;
          const maxX = Math.max(minX, layout.width - node.radius - 5);
          const minY = node.radius + 5;
          const maxY = Math.max(minY, layout.height - node.radius - 5);
          const nx = Math.round(Math.min(maxX, Math.max(minX, rawX)) * 10) / 10;
          const ny = Math.round(Math.min(maxY, Math.max(minY, rawY)) * 10) / 10;
          const nextLayout: Layout = {
            ...layout,
            nodes: layout.nodes.map((item) => (item.id === drag.nodeId ? { ...item, x: nx, y: ny } : item)),
          };
          return $.set({ ...m, layout: nextLayout, drag: nextDrag });
        }
        const perPixel = layout.width / (m.stage.width || 1);
        return $.set({
          ...m,
          drag: nextDrag,
          view: { ...m.view, tx: drag.originX + dx * perPixel, ty: drag.originY + dy * perPixel },
        });
      }
      const panelDrag = m.panelDrag;
      if (panelDrag && panelDrag.pointerId === pointerId) {
        const dx = x - panelDrag.startX;
        const dy = y - panelDrag.startY;
        if (!panelDrag.moved && Math.hypot(dx, dy) < 3) return $.model;
        const position = clampPanel(
          panelDrag.left + dx,
          panelDrag.top + dy,
          panelDrag.hostW,
          panelDrag.hostH,
          panelDrag.panelW,
          panelDrag.panelH,
        );
        return $.set({ ...m, panelPos: position, panelDrag: { ...panelDrag, moved: true } });
      }
      return $.model;
    },

    PointerUp: ($, { pointerId }) => {
      const m = asApp($.model);
      if (m.drag && m.drag.pointerId === pointerId) {
        const wasMoved = m.drag.moved;
        const step = $.set({ ...m, drag: null, skipNextClick: wasMoved });
        return wasMoved ? step.run(ClearClickSuppressCommand.make()) : step;
      }
      if (m.panelDrag && m.panelDrag.pointerId === pointerId) {
        return $.set({ ...m, panelDrag: null });
      }
      return $.model;
    },

    ClearClickSuppress: ($) => {
      const m = asApp($.model);
      if (!m.skipNextClick) return $.model;
      return $.set({ ...m, skipNextClick: false });
    },

    GraphNodeKey: ($, { kind, id, key, shift }) => {
      const m = asApp($.model);
      if (key === "Enter" || key === " ") {
        if (kind === "dish") {
          const next = applyDishToggle(m, id);
          return next === m ? $.model : $.set(next);
        }
        const next = togglePick(m, id);
        if (next === m) return $.model;
        const step = $.set(next);
        return next.source === "database" && next.picks.length >= 2
          ? step.run(FetchMatches.make({ keys: picksKey(next.picks) }))
          : step;
      }
      const arrows: Record<string, readonly [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const direction = arrows[key];
      if (!direction) return $.model;
      const layout = m.layout;
      if (!layout) return $.model;
      const nodeId = kind === "dish" ? `dish:${id}` : `ingredient:${id}`;
      const node = layout.nodes.find((item) => item.id === nodeId);
      if (!node) return $.model;
      const stepSize = (shift ? 3 : 1) * 12;
      const minX = node.radius + 5;
      const maxX = Math.max(minX, layout.width - node.radius - 5);
      const minY = node.radius + 5;
      const maxY = Math.max(minY, layout.height - node.radius - 5);
      const nx = Math.round(Math.min(maxX, Math.max(minX, node.x + direction[0] * stepSize)) * 10) / 10;
      const ny = Math.round(Math.min(maxY, Math.max(minY, node.y + direction[1] * stepSize)) * 10) / 10;
      const nextLayout: Layout = {
        ...layout,
        nodes: layout.nodes.map((item) => (item.id === nodeId ? { ...item, x: nx, y: ny } : item)),
      };
      return $.set({ ...m, layout: nextLayout });
    },

    ZoomGraph: ($, { direction }) => {
      const m = asApp($.model);
      const layout = m.layout;
      if (!layout) return $.model;
      const factor = direction === "in" ? 1.22 : 1 / 1.22;
      const maxScale = layout.dense ? 6 : 2.8;
      const nextScale = Math.min(maxScale, Math.max(0.8, m.view.scale * factor));
      if (nextScale === m.view.scale) return $.model;
      const cx = (layout.width || m.stage.width) / 2;
      const cy = (layout.height || m.stage.height) / 2;
      const ratio = nextScale / m.view.scale;
      return $.set({
        ...m,
        view: {
          scale: nextScale,
          tx: cx - (cx - m.view.tx) * ratio,
          ty: cy - (cy - m.view.ty) * ratio,
        },
      });
    },

    ResetGraphView: ($) => {
      const m = asApp($.model);
      return $.set({ ...m, view: { scale: 1, tx: 0, ty: 0 } });
    },

    PanelPointerDown: ($, { x, y, button, pointerId }) => {
      const m = asApp($.model);
      if (button !== 0 || m.panelDrag !== null || m.selectedDishIds.length === 0) return $.model;
      return $.run(MeasurePanelDrag.make({ pointerId, x, y }));
    },

    PanelDragStarted: ($, payload) => {
      const m = asApp($.model);
      const drag: PanelDrag = { ...payload, moved: false };
      return $.set({ ...m, panelDrag: drag });
    },

    PanelKeyMove: ($, { dx, dy }) => {
      const m = asApp($.model);
      if (m.selectedDishIds.length === 0) return $.model;
      return $.run(PanelKeyMoveCommand.make({ dx, dy }));
    },

    PanelKeyMoved: ($, position) => {
      const m = asApp($.model);
      return $.set({ ...m, panelPos: { left: position.left, top: position.top } });
    },

    SearchChanged: ($, { value }) => {
      const m = asApp($.model);
      const { model, command } = applySearchRefresh(m, value);
      const step = $.set(model);
      return command ? step.run(command) : step;
    },

    SearchFocused: ($) => {
      const m = asApp($.model);
      const query = cleanText(m.query, 80) as string;
      if (!query) return $.model;
      if (m.search.open && m.search.query === query) return $.model;
      const { model, command } = applySearchRefresh(m, m.query);
      const step = $.set(model);
      return command ? step.run(command) : step;
    },

    SearchLoaded: ($, { query, results }) => {
      const m = asApp($.model);
      const next = applySearchLoaded(m, query, results);
      if (next === m) return $.model;
      return $.set(next);
    },

    SearchSubmitted: ($) => {
      const m = asApp($.model);
      const query = cleanText(m.query, 80) as string;
      if (!query) return $.model;
      if (m.search.open && m.search.query === query) {
        const first = (m.search.results as Dish[])[0];
        if (first) {
          const next = applyDishToggle(m, first.id);
          return next === m ? $.model : $.set(next);
        }
        return $.set({ ...m, announcement: "No dish matches that search." });
      }
      if (m.source !== "database") {
        const results = (searchDishes(allDishes(m), query) as Dish[]).slice(0, 6);
        if (results.length) {
          const withResults: AppModel = { ...m, search: { query, open: true, results, selectFirst: false } };
          const next = applyDishToggle(withResults, results[0].id);
          return next === withResults ? $.model : $.set(next);
        }
        return $.set({ ...m, announcement: "No dish matches that search." });
      }
      return $.set({
        ...m,
        search: { query: m.search.query, open: false, results: [], selectFirst: true },
      }).run(RunSearch.make({ query }));
    },

    SearchClosed: ($) => {
      const m = asApp($.model);
      return $.set({ ...m, search: { query: "", open: false, results: [], selectFirst: false } });
    },

    SearchResultsKey: ($, { key }) => {
      const m = asApp($.model);
      if (key === "Escape") {
        return $.set({ ...m, search: { query: "", open: false, results: [], selectFirst: false } }).run(
          FocusField.make({ id: "dish-search" }),
        );
      }
      if (key === "ArrowDown") return $.run(MoveSearchResultFocus.make({ step: 1 }));
      if (key === "ArrowUp") return $.run(MoveSearchResultFocus.make({ step: -1 }));
      return $.model;
    },

    SearchSuggestion: ($, { value }) => {
      const m = asApp($.model);
      const { model, command } = applySearchRefresh(m, value);
      const step = $.set(model).run(FocusSearch.make({ scroll: false }));
      return command ? step.run(command) : step;
    },

    SlashPressed: ($) => {
      const m = asApp($.model);
      if (m.submit.open) return $.model;
      let next: AppModel = m;
      const commands = [];
      if (m.section !== "studio") {
        next = { ...next, section: "studio" };
        commands.push(ShowSection.make({ section: "studio", scroll: true, focusTab: false, push: true }));
      }
      const query = cleanText(m.query, 80) as string;
      if (query) {
        const { model, command } = applySearchRefresh(next, next.query);
        next = model;
        if (command) commands.push(command);
      }
      commands.push(FocusSearch.make({ scroll: true }));
      let step = $.set(next);
      for (const command of commands) step = step.run(command);
      return step;
    },

    FeedTabChanged: ($, { tab }) => {
      const m = asApp($.model);
      if (m.feedTab === tab) return $.model;
      return $.set({ ...m, feedTab: tab as AppModel["feedTab"] });
    },

    SupportToggled: ($, { id }) => {
      const m = asApp($.model);
      const item = allFeedItems(m).find((entry) => entry.id === id);
      if (!item) return $.model;
      const active = !m.feedSupport.includes(id);
      const feedSupport = toggleId(m.feedSupport, id) as string[];
      writeStorage(KEYS.feedSupport, feedSupport);
      const announcement =
        item.kind === "chef"
          ? active
            ? `You backed ${item.author}’s test dish.`
            : `You removed your backing from ${item.author}’s dish.`
          : active
            ? `You liked ${item.author}’s note.`
            : `You removed your like from ${item.author}’s note.`;
      return $.set({ ...m, feedSupport, announcement });
    },

    PostAuthorChanged: ($, { value }) => {
      const m = asApp($.model);
      return $.set({ ...m, postAuthor: value, postError: "", postErrorField: "" });
    },

    PostDishChanged: ($, { value }) => {
      const m = asApp($.model);
      return $.set({ ...m, postDishId: value, postError: "", postErrorField: "" });
    },

    PostNoteChanged: ($, { value }) => {
      const m = asApp($.model);
      return $.set({ ...m, postNote: value, postError: "", postErrorField: "" });
    },

    PostSubmitted: ($) => {
      const m = asApp($.model);
      const author = (cleanText(m.postAuthor, LIMITS.name) as string) || "Guest foodie";
      const dish = findDish(m, m.searchDishes, m.postDishId);
      const note = cleanText(m.postNote, LIMITS.note) as string;
      if (!dish) {
        return $.set(applyPostError(m, "Choose a dish first.", "dish")).run(
          FocusField.make({ id: "post-dish" }),
        );
      }
      if (!note) {
        return $.set(applyPostError(m, "Add a short tasting note before posting.", "note")).run(
          FocusField.make({ id: "post-note" }),
        );
      }
      const id = newId("note");
      const item: FeedItem = {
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
      const localFeed = [item, ...m.localFeed].slice(0, LIMITS.localFeed);
      writeStorage(KEYS.localFeed, localFeed);
      return $.set({
        ...m,
        localFeed,
        feedTab: "new",
        postAuthor: "",
        postDishId: "",
        postNote: "",
        postError: "",
        postErrorField: "",
        announcement: "Your tasting note is at the top of the New feed.",
      }).run(FocusFeedCard.make({ id }));
    },

    AreaChanged: ($, { area }) => {
      const m = asApp($.model);
      if (m.activeArea === area) return $.model;
      return $.set({ ...m, activeArea: area });
    },

    OfferSaveToggled: ($, { id }) => {
      const m = asApp($.model);
      const offer = offers.find((item) => item.id === id);
      if (!offer) return $.model;
      const saved = !m.savedOffers.includes(id);
      const savedOffers = toggleId(m.savedOffers, id) as string[];
      writeStorage(KEYS.savedOffers, savedOffers);
      return $.set({
        ...m,
        savedOffers,
        announcement: saved ? `Offer from ${offer.restaurant} saved.` : `Offer from ${offer.restaurant} removed from saved.`,
      });
    },

    CopyCode: ($, { code, offerId }) => $.run(CopyCodeCommand.make({ code, offerId })),

    CopyCompleted: ($, { code, offerId, ok }) => {
      const m = asApp($.model);
      return $.set({
        ...m,
        copy: { code, status: ok ? "copied" : "error" },
        announcement: ok ? `Code ${code} copied.` : `Could not copy code ${code}. Select the code and copy it by hand.`,
      }).run(ResetCopy.make({ code, offerId }));
    },

    CopyReset: ($, { code }) => {
      const m = asApp($.model);
      if (!m.copy || m.copy.code !== code) return $.model;
      return $.set({ ...m, copy: null });
    },

    SubmitDialogOpened: ($) => {
      const m = asApp($.model);
      return $.set({
        ...m,
        submit: { open: true, ...EMPTY_SUBMIT },
        submitError: "",
        submitErrorField: "",
      }).run(FocusFieldLater.make({ id: "submit-name" }));
    },

    SubmitDialogClosed: ($) => {
      const m = asApp($.model);
      if (!m.submit.open) return $.model;
      return $.set({ ...m, submit: { ...m.submit, open: false } });
    },

    SubmitFieldChanged: ($, { field, value }) => {
      const m = asApp($.model);
      if (!["name", "author", "country", "origin", "story", "ingredients", "steps"].includes(field)) return $.model;
      return $.set({
        ...m,
        submit: { ...m.submit, [field]: value },
        submitError: "",
        submitErrorField: "",
      });
    },

    RecipeSubmitted: ($) => {
      const m = asApp($.model);
      const { model, focusFieldId, feedId } = applyRecipeSubmit(m);
      if (focusFieldId) {
        return $.set(model).run(FocusFieldLater.make({ id: focusFieldId }));
      }
      return $.set(model)
        .run(ShowSection.make({ section: "community", scroll: true, focusTab: false, push: true }))
        .run(FocusFeedCard.make({ id: feedId ?? "" }));
    },
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([{ key: "/", message: Msg.SlashPressed() }]),
    hashSubscription,
  ],
  view,
});
