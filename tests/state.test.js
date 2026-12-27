import test from "node:test";
import assert from "node:assert/strict";
import {
  applyCustomIngredient,
  applyDishToggle,
  applyLoadedGraph,
  applyMatchesLoaded,
  applyPairing,
  createState,
  findDish,
  hydrateState,
  normalizeLocalRecipe,
  picksKey,
  selectedDishes,
  setSearchResults,
  submitPost,
  togglePick,
  toggleSpatialFocus,
} from "../src/state.js";
import { nodeSummaries, renderApp, renderPage, searchResultsHtml } from "../server/render.js";
import { seedDishes } from "../src/state.js";

test('createState starts offline with an empty selection and workspace', () => {
  const state = createState();
  assert.equal(state.source, "offline");
  assert.deepEqual(state.picks, []);
  assert.deepEqual(state.selectedDishIds, []);
  assert.equal(state.hydrated, false);
});

test("togglePick adds and removes an ingredient and applies custom input", () => {
  const state = createState();
  assert.equal(togglePick(state, "tomato"), true);
  assert.equal(togglePick(state, "basil"), true);
  assert.equal(state.picks.length, 2);
  assert.equal(picksKey(state.picks), "tomato|basil");
  assert.equal(togglePick(state, "tomato"), true);
  assert.equal(state.picks.length, 1);

  state.customIngredient = "";
  assert.equal(applyCustomIngredient(state), false);
  assert.match(state.ingredientError, /Type an ingredient/);
  state.customIngredient = "lime";
  assert.equal(applyCustomIngredient(state), true);
  assert.ok(state.picks.some((pick) => pick.key === "lime"));
  assert.equal(state.customIngredient, "");
  applyCustomIngredient(state);
  state.customIngredient = "lime";
  assert.equal(applyCustomIngredient(state), false);
  assert.match(state.ingredientError, /already on the map/);
});

test("applyPairing selects the starter pairing and dish toggle updates the selected list", () => {
  const state = createState();
  applyPairing(state, "tomato|basil");
  assert.deepEqual(state.picks.map((pick) => pick.key), ["tomato", "basil"]);
  assert.equal(applyDishToggle(state, "margherita-pizza"), true);
  assert.equal(state.selectedDishIds[0], "margherita-pizza");
  assert.equal(findDish(state, state.searchDishes, "margherita-pizza")?.name, "Margherita Pizza");
  assert.equal(selectedDishes(state).length, 1);
  applyDishToggle(state, "margherita-pizza");
  assert.deepEqual(state.selectedDishIds, []);
});

test("matches and search results merge without dropping the local recipes", () => {
  const state = createState();
  applyPairing(state, "tomato|basil");
  const key = picksKey(state.picks);
  applyMatchesLoaded(state, key, [
    {
      dish: { id: "db-pizza", name: "DB Pizza", cuisine: "Italian", country: "Italy", ingredients: [], steps: [] },
      missing: [{ name: "olive oil", label: "Olive oil", amount: "1 tbsp" }],
    },
  ]);
  assert.equal(state.matches.key, key);
  assert.equal(state.matches.results[0].dish.name, "DB Pizza");
  assert.equal(state.matches.results[0].missing[0].label, "Olive oil");
  assert.ok(state.searchDishes.some((dish) => dish.id === "db-pizza"));

  setSearchResults(state, "pizza", [{ id: "db-search", name: "DB Search Pizza", ingredients: [], steps: [] }]);
  assert.equal(state.search.open, true);
  assert.equal(state.search.query, "pizza");
  assert.ok(state.search.results.some((dish) => dish.id === "db-pizza" || dish.id === "db-search"));
  assert.ok(searchResultsHtml(state).includes("search-results"));
});

test("submitPost validates, adds a local note, and clears the composer", () => {
  const state = createState();
  state.postDishId = "margherita-pizza";
  state.postNote = "";
  const missing = submitPost(state);
  assert.equal(missing.focusFieldId, "post-note");
  assert.match(state.postError, /tasting note/);

  state.postAuthor = "Sam";
  state.postNote = "Bright and herby.";
  const ok = submitPost(state);
  assert.ok(ok.feedId);
  assert.equal(state.localFeed.length, 1);
  assert.equal(state.localFeed[0].note, "Bright and herby.");
  assert.equal(state.feedTab, "new");
  assert.equal(state.postNote, "");
});

test("hydrateState restores valid local recipes and filters bad ids", () => {
  const state = createState();
  const recipe = normalizeLocalRecipe({
    id: "recipe-1",
    name: "Lime Rice",
    country: "Mexico",
    story: "A quick family rice.",
    ingredients: [
      { name: "rice", label: "Rice", amount: "1 cup" },
      { name: "lime", label: "Lime", amount: "1" },
    ],
    steps: ["Cook the rice.", "Squeeze the lime.", "Mix and serve."],
  });
  assert.ok(recipe);
  hydrateState(state, {
    localRecipes: [recipe],
    localFeed: [{ id: "note-1", dishId: "recipe-1", note: "Good.", author: "Sam" }],
    feedSupport: ["feed-maya-ramen", "not-real"],
    savedOffers: ["casa-lumen-pasta", "nope"],
  });
  assert.equal(state.hydrated, true);
  assert.equal(state.localRecipes.length, 1);
  assert.equal(state.localFeed.length, 1);
  assert.deepEqual(state.feedSupport, ["feed-maya-ramen"]);
  assert.deepEqual(state.savedOffers, ["casa-lumen-pasta"]);
});

test("applyLoadedGraph moves the state online or offline", () => {
  const state = createState();
  const dishes = seedDishes.slice(0, 2);
  applyLoadedGraph(state, {
    dishes,
    ingredients: [],
    graph: { nodes: [], edges: [] },
    meta: { totalDishes: 10, totalIngredients: 5, shownDishes: 2, shownIngredients: 0 },
  });
  assert.equal(state.source, "database");
  assert.equal(state.dbDishes.length, 2);
  applyLoadedGraph(state, null);
  assert.equal(state.source, "offline");
  assert.equal(state.dbGraph, null);
});

test("toggleSpatialFocus focuses and clears an ingredient", () => {
  const state = createState();
  toggleSpatialFocus(state, "ingredient", "tomato");
  assert.deepEqual(state.spatialFocus, { kind: "ingredient", id: "tomato" });
  toggleSpatialFocus(state, "ingredient", "tomato");
  assert.equal(state.spatialFocus, null);
});

test("renderApp and renderPage output htmx fragments and the shell", () => {
  const state = createState();
  const app = renderApp(state, {});
  assert.ok(app.includes('id="app-view"'));
  assert.ok(app.includes('hx-post="/htmx/dish-toggle"'));
  assert.ok(app.includes('id="selected-dishes"'));
  assert.ok(app.includes('id="spatial-data"'));
  assert.ok(app.includes('id="dish-search"'));
  assert.ok(app.includes('hx-get="/htmx/search"'));
  assert.ok(app.includes('id="graph-stage"'));
  assert.ok(app.includes("persist-data"));
  assert.ok(app.includes('id="node-summaries"'));

  const page = renderPage(state, {}, "assets/main-test.js");
  assert.ok(page.startsWith("<!doctype html>"));
  assert.ok(page.includes('<div id="app"><div id="app-view"'));
  assert.ok(page.includes('src="./assets/main-test.js"'));
});

test("nodeSummaries describes every graph node for hover cards", () => {
  const state = createState();
  const summaries = nodeSummaries(state);
  const ids = Object.keys(summaries);
  assert.ok(ids.length >= 57, "every seed dish and ingredient has a summary");
  const dish = summaries["dish:margherita-pizza"];
  assert.equal(dish.kind, "dish");
  assert.equal(dish.title, "Margherita Pizza");
  assert.ok(dish.meta.includes("Italian"), "dish summary has cuisine/country");
  assert.ok(dish.detail.includes("ingredient") && dish.detail.includes("step"), "dish summary has ingredient and step counts");
  assert.ok(dish.description.length > 20);
  assert.ok(dish.hint.includes("select"));
  const ingredient = summaries["ingredient:tomato"];
  assert.equal(ingredient.kind, "ingredient");
  assert.equal(ingredient.title, "Tomato");
  assert.match(ingredient.meta, /Used by \d+ dishes? in this view/);
  assert.ok(!/dishs/.test(ingredient.meta));
  assert.ok(ingredient.detail.includes("Margherita Pizza"));
  assert.ok(ingredient.hint.includes("picks"));
});
