import test from 'node:test';
import assert from 'node:assert/strict';
import { dishes, feedItems, ingredientCatalog, starterPairings } from '../src/data.js';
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
} from '../src/logic.js';

test('toggleId adds and removes an id without changing the input', () => {
  const start = ['a'];
  assert.deepEqual(toggleId(start, 'b'), ['a', 'b']);
  assert.deepEqual(toggleId(start, 'a'), []);
  assert.deepEqual(start, ['a']);
});

test('sanitizeIds keeps only known, unique ids', () => {
  assert.deepEqual(sanitizeIds(['b', 'x', 'b', 'a', 4], ['a', 'b']), ['b', 'a']);
  assert.deepEqual(sanitizeIds('nope', ['a']), []);
});

test('text helpers trim, limit, and capitalize safely', () => {
  assert.equal(cleanText('  Maya   Lin  ', 20), 'Maya Lin');
  assert.equal(cleanText('abcdef', 4), 'abcd');
  assert.equal(cleanText(null, 10), '');
  assert.equal(titleCase('black beans'), 'Black Beans');
  assert.equal(pluralize(1, 'note'), '1 note');
  assert.equal(pluralize(2, 'note'), '2 notes');
  assert.equal(pluralize(3, 'dish', 'dishes'), '3 dishes');
});

test('normalizeIngredient handles plurals, aliases, and punctuation', () => {
  assert.equal(normalizeIngredient('  Tomatoes '), 'tomato');
  assert.equal(normalizeIngredient('Black beans'), 'black bean');
  assert.equal(normalizeIngredient('ramen noodles'), 'ramen');
  assert.equal(normalizeIngredient('Peaches!'), 'peach');
  assert.equal(normalizeIngredient('couscous'), 'couscous');
  assert.equal(normalizeIngredient(''), '');
});

test('findDishMatches requires at least 2 picks and uses every pick', () => {
  const two = findDishMatches(dishes, ['tomato', 'basil']);
  assert.equal(two[0].dish.id, 'margherita-pizza');

  const three = findDishMatches(dishes, ['tomato', 'basil', 'mozzarella']);
  assert.equal(three[0].dish.id, 'margherita-pizza');
  assert.equal(three[0].matched.length, 3);

  const four = findDishMatches(dishes, ['pizza dough', 'tomato', 'mozzarella', 'basil']);
  assert.equal(four[0].dish.id, 'margherita-pizza');
  assert.equal(four[0].matched.length, 4);

  assert.deepEqual(findDishMatches(dishes, ['tomato']), []);
  assert.deepEqual(findDishMatches(dishes, []), []);
  assert.deepEqual(findDishMatches(dishes, ['tomato', 'basil', 'mozzarella', 'peach']), []);
  assert.deepEqual(findDishMatches(dishes, ['tomato', 'peach']), []);
});

test('every starter pairing has at least one real dish', () => {
  for (const pairing of starterPairings) {
    const matches = findDishMatches(dishes, pairing.keys);
    assert.ok(matches.length > 0, `${pairing.label} should match a dish`);
  }
});

test('searchDishes finds names, countries, and ingredients', () => {
  assert.equal(searchDishes(dishes, 'miso ramen')[0].id, 'miso-ramen');
  assert.ok(searchDishes(dishes, 'peach').some((dish) => dish.id === 'miso-peach-sorbet'));
  assert.ok(searchDishes(dishes, 'Italy').some((dish) => dish.id === 'margherita-pizza'));
  assert.ok(searchDishes(dishes, 'beans').some((dish) => dish.id === 'coffee-beet-tamal'));
  assert.deepEqual(searchDishes(dishes, 'zzzz'), []);
  assert.deepEqual(searchDishes(dishes, '   '), []);
});

test('recipe line parsing keeps labels, amounts, and steps', () => {
  assert.deepEqual(parseIngredientLines('Tomatoes | 400 g\n\nBasil'), [
    { name: 'tomato', label: 'Tomatoes', amount: '400 g' },
    { name: 'basil', label: 'Basil', amount: '' },
  ]);
  assert.deepEqual(parseStepLines('  First step  \n\nSecond   step '), ['First step', 'Second step']);
});

test('seed recipes carry complete detail for every dish', () => {
  assert.ok(dishes.length >= 10);
  for (const dish of dishes) {
    assert.ok(dish.country && dish.origin && dish.story, `${dish.name} needs origin detail`);
    assert.ok(dish.ingredients.length >= 2, `${dish.name} needs at least 2 ingredients`);
    assert.ok(dish.steps.length >= 3, `${dish.name} needs at least 3 steps`);
  }
});

test('buildFlavourGraph links every sample dish and ingredient', () => {
  const graph = buildFlavourGraph(dishes, ingredientCatalog);
  const dishNodes = graph.nodes.filter((node) => node.type === 'dish');
  const ingredientNodes = graph.nodes.filter((node) => node.type === 'ingredient');
  assert.equal(dishNodes.length, dishes.length);
  assert.ok(ingredientNodes.length >= 40, 'sample graph should hold the full ingredient set');
  assert.ok(graph.edges.length > 60, 'sample graph should hold a dense set of links');
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const edgeIds = new Set();
  for (const edge of graph.edges) {
    assert.ok(nodeIds.has(edge.source) && nodeIds.has(edge.target), 'edge must link real nodes');
    assert.ok(!edgeIds.has(edge.id), 'edge ids must be unique');
    edgeIds.add(edge.id);
  }
  for (const node of ingredientNodes) {
    assert.ok(graph.edges.some((edge) => edge.source === node.id), `${node.label} needs at least one dish link`);
  }
  assert.equal(ingredientNodes.find((node) => node.key === 'tomato').emoji, '🍅');
});

test('dishIngredientKeys returns normalized unique keys for a dish', () => {
  const pizza = dishes.find((dish) => dish.id === 'margherita-pizza');
  const keys = dishIngredientKeys(pizza);
  assert.equal(keys.length, pizza.ingredients.length);
  for (const needed of ['pizza dough', 'tomato', 'mozzarella', 'basil']) assert.ok(keys.includes(needed), needed);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(dishIngredientKeys({ ingredients: [{ name: 'Tomatoes' }, { label: 'tomatoes' }, { name: 'Basil' }] }), ['tomato', 'basil']);
  assert.deepEqual(dishIngredientKeys(null), []);
});

test('resolveSection maps hashes to a known section and falls back to the graph', () => {
  assert.deepEqual(SECTION_IDS, ['studio', 'community', 'local']);
  assert.equal(resolveSection('#community'), 'community');
  assert.equal(resolveSection('#local'), 'local');
  assert.equal(resolveSection(' #STUDIO '), 'studio');
  assert.equal(resolveSection('#nope'), 'studio');
  assert.equal(resolveSection(''), 'studio');
  assert.equal(resolveSection(undefined), 'studio');
});

test('rankPopularDishes ranks by current feed activity and local support', () => {
  const sampleDishes = [
    { id: 'a', name: 'Alpha' },
    { id: 'b', name: 'Beta' },
    { id: 'c', name: 'Gamma' },
    { id: 'd', name: 'Delta' },
  ];
  const feed = [
    { id: 'f1', dishId: 'b', kind: 'foodie', likes: 5 },
    { id: 'f2', dishId: 'a', kind: 'chef', backs: 4 },
    { id: 'f3', dishId: 'c', kind: 'foodie', likes: 9 },
    { id: 'f4', dishId: 'd', kind: 'foodie', likes: 0 },
  ];
  const top = rankPopularDishes(sampleDishes, feed, [], 2);
  assert.deepEqual(top.map((entry) => [entry.dish.id, entry.score]), [['c', 9], ['b', 5]]);
  const withSupport = rankPopularDishes(sampleDishes, feed, ['f2'], 2);
  assert.deepEqual(withSupport.map((entry) => [entry.dish.id, entry.score]), [['c', 9], ['a', 5]]);
  assert.deepEqual(rankPopularDishes(sampleDishes, [], [], 3), []);
  assert.equal(rankPopularDishes(dishes, feedItems, [], 3).length, 3);
});

test('layoutFlavourGraph is deterministic and keeps nodes inside the stage', () => {
  const graph = buildFlavourGraph(dishes, ingredientCatalog);
  const wide = layoutFlavourGraph(graph, 1200, 720);
  assert.equal(wide.nodes.length, graph.nodes.length);
  assert.equal(wide.edges.length, graph.edges.length);
  for (const node of wide.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
    assert.ok(node.x >= 0 && node.x <= 1200, `${node.label} must stay inside the width`);
    assert.ok(node.y >= 0 && node.y <= 720, `${node.label} must stay inside the height`);
  }
  const again = layoutFlavourGraph(graph, 1200, 720);
  assert.deepEqual(
    again.nodes.map((node) => [node.x, node.y]),
    wide.nodes.map((node) => [node.x, node.y]),
  );
  const compact = layoutFlavourGraph(graph, 390, 560);
  assert.equal(compact.compact, true);
  assert.equal(compact.width, 390);
  assert.equal(compact.height, 560);
  assert.ok(compact.nodes.every((node) => node.x >= 0 && node.x <= 390 && node.y >= 0 && node.y <= 560));
});

test('layoutFlavourGraph uses the dense layout for the full database graph', () => {
  const nodes = [];
  const edges = [];
  for (let index = 0; index < 600; index += 1) {
    nodes.push({ id: `ingredient:i${index}`, type: 'ingredient', key: `i${index}`, label: `Ingredient ${index}`, emoji: '✦' });
  }
  for (let index = 0; index < 500; index += 1) {
    nodes.push({ id: `dish:d${index}`, type: 'dish', dishId: `d${index}`, label: `Dish ${index}`, emoji: '🍲' });
  }
  for (let index = 0; index < 500; index += 1) {
    for (let step = 0; step < 4; step += 1) {
      const ingredient = (index * 3 + step) % 600;
      edges.push({
        id: `edge-${index}-${step}`,
        source: `ingredient:i${ingredient}`,
        target: `dish:d${index}`,
        ingredientKey: `i${ingredient}`,
        dishId: `d${index}`,
      });
    }
  }
  const graph = { nodes, edges };
  const started = Date.now();
  const layout = layoutFlavourGraph(graph, 1200, 720);
  assert.equal(layout.dense, true);
  assert.equal(layout.nodes.length, nodes.length);
  assert.equal(layout.edges.length, edges.length);
  assert.ok(Date.now() - started < 4000, 'dense layout must stay fast');
  for (const node of layout.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
    assert.ok(node.x >= 0 && node.x <= layout.width, `${node.label} must stay inside the width`);
    assert.ok(node.y >= 0 && node.y <= layout.height, `${node.label} must stay inside the height`);
  }
  const again = layoutFlavourGraph(graph, 1200, 720);
  assert.deepEqual(
    again.nodes.map((node) => [node.x, node.y]),
    layout.nodes.map((node) => [node.x, node.y]),
  );
});
