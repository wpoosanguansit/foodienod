import test from 'node:test';
import assert from 'node:assert/strict';
import { dishes, feedItems, ingredientCatalog, starterPairings } from '../src/data.js';
import {
  buildFlavourGraph,
  cleanText,
  dishIngredientKeys,
  findDishMatches,
  layoutFlavourGraph,
  layoutSpatialGraph,
  moveSpatialNode,
  normalizeIngredient,
  projectSpatialScene,
  parseIngredientLines,
  parseStepLines,
  pluralize,
  projectSpatialNode,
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
  assert.deepEqual(SECTION_IDS, ['studio', '3d', 'community', 'local']);
  assert.equal(resolveSection('#3d'), '3d');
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

test('layoutSpatialGraph places dishes inside ingredients in 3D and is deterministic', () => {
  const graph = buildFlavourGraph(dishes, ingredientCatalog);
  const scene = layoutSpatialGraph(graph);
  assert.equal(scene.nodes.length, graph.nodes.length);
  assert.equal(scene.edges.length, graph.edges.length);
  const dishNodes = scene.nodes.filter((node) => node.type === 'dish');
  const ingredientNodes = scene.nodes.filter((node) => node.type !== 'dish');
  assert.equal(dishNodes.length, graph.nodes.filter((node) => node.type === 'dish').length);
  assert.equal(ingredientNodes.length, graph.nodes.filter((node) => node.type !== 'dish').length);
  for (const node of scene.nodes) {
    assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y) && Number.isFinite(node.z));
  }
  const maxDishRadius = Math.max(...dishNodes.map((node) => Math.hypot(node.x, node.y, node.z)));
  const minIngredientRadius = Math.min(...ingredientNodes.map((node) => Math.hypot(node.x, node.y, node.z)));
  assert.ok(maxDishRadius <= 96.1, 'dish models stay on the inner shell');
  assert.ok(maxDishRadius >= 80, 'dish models spread over the wide inner shell, not the center');
  assert.ok(minIngredientRadius >= 131, 'ingredient spheres stay on the outer shell');
  const again = layoutSpatialGraph(graph);
  assert.deepEqual(
    again.nodes.map((node) => [node.x, node.y, node.z]),
    scene.nodes.map((node) => [node.x, node.y, node.z]),
  );
});

test('projectSpatialNode projects depth, scale, and screen points', () => {
  const view = { yaw: 0, pitch: 0, zoom: 1 };
  const near = projectSpatialNode({ x: 0, y: 0, z: 60 }, view, 1200, 720);
  const far = projectSpatialNode({ x: 0, y: 0, z: -60 }, view, 1200, 720);
  assert.ok(near.scale > far.scale, 'closer nodes project larger');
  assert.ok(near.depth > far.depth);
  assert.equal(near.x, 600);
  assert.equal(near.y, 360);
  const wider = projectSpatialNode({ x: 0, y: 0, z: 0 }, { ...view, zoom: 1.5 }, 1200, 720);
  const base = projectSpatialNode({ x: 0, y: 0, z: 0 }, view, 1200, 720);
  assert.ok(wider.scale > base.scale, 'zoom changes the projection scale');
  const side = projectSpatialNode({ x: 60, y: 0, z: 0 }, { yaw: Math.PI / 2, pitch: 0, zoom: 1 }, 1200, 720);
  assert.ok(Math.abs(side.x - 600) < 1 && side.depth < 0, 'yaw turns x toward depth');
  const empty = projectSpatialNode({}, undefined, 1200, 720);
  assert.ok(Number.isFinite(empty.x) && Number.isFinite(empty.y) && empty.scale > 0);
});

test('projectSpatialScene spreads the 3D graph over the whole view box', () => {
  const graph = buildFlavourGraph(dishes, ingredientCatalog);
  const scene = layoutSpatialGraph(graph);
  const view = { yaw: -0.55, pitch: 0.32, zoom: 1 };
  const width = 1440;
  const height = 740;
  const { points, fit } = projectSpatialScene(scene.nodes, view, width, height);
  assert.equal(points.size, scene.nodes.length);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points.values()) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  assert.ok(minX >= 0 && maxX <= width && minY >= 0 && maxY <= height, 'all points stay inside the view');
  assert.ok(maxX - minX > width * 0.6, 'the graph uses most of the width');
  assert.ok(maxY - minY > height * 0.6, 'the graph uses most of the height');
  assert.ok(Number.isFinite(fit.sx) && Number.isFinite(fit.sy) && fit.sx > 0.6 && fit.sy > 0.6);
  const zoomed = projectSpatialScene(scene.nodes, { ...view, zoom: 1.5 }, width, height);
  const wide = Math.max(...[...zoomed.points.values()].map((p) => p.x)) - Math.min(...[...zoomed.points.values()].map((p) => p.x));
  assert.ok(wide > (maxX - minX) * 1.2, 'zoom enlarges the fitted scene');
});

test('moveSpatialNode moves a node freely and stops at the view edge', () => {
  const view = { yaw: 0, pitch: 0, zoom: 1 };
  const width = 1200;
  const height = 720;
  const stage = { width, height };
  const node = { id: 'n', x: 30, y: 20, z: 20, radius: 11 };
  const { points, fit } = projectSpatialScene([node], view, width, height);
  const before = points.get('n');
  const right = moveSpatialNode(node, view, { dx: 40, dy: 0 }, width, height, stage, fit);
  assert.ok(right.x > node.x, 'drag right moves the node along +x');
  const rightPoint = projectSpatialNode(right, view, width, height);
  const rightFitted = fit.tx + fit.sx * rightPoint.x;
  assert.ok(rightFitted > before.x, 'drag right moves the node right on screen');
  const down = moveSpatialNode(node, view, { dx: 0, dy: 40 }, width, height, stage, fit);
  assert.ok(down.y > node.y, 'drag down moves the node along +y');
  const shell = Math.hypot(node.x, node.y, node.z);
  const far = moveSpatialNode(node, view, { dx: 260, dy: 180 }, width, height, stage, fit);
  assert.ok(Math.abs(Math.hypot(far.x, far.y, far.z) - shell) > 1, 'a node leaves its shell when dragged');
  const huge = moveSpatialNode(node, view, { dx: 99999, dy: 99999 }, width, height, stage, fit);
  const edge = projectSpatialNode(huge, view, width, height);
  assert.ok(fit.tx + fit.sx * edge.x <= width && fit.ty + fit.sy * edge.y <= height, 'the node stops at the view edge');
  const turned = { yaw: 0.8, pitch: 0.3, zoom: 1.4 };
  const turnedFit = projectSpatialScene([node], turned, width, height).fit;
  const moved = moveSpatialNode(node, turned, { dx: 25, dy: -15 }, width, height, stage, turnedFit);
  assert.ok(Number.isFinite(moved.x) && Number.isFinite(moved.y) && Number.isFinite(moved.z));
  const smallStage = { width: 400, height: 240 };
  const small = moveSpatialNode(node, view, { dx: 40, dy: 0 }, width, height, smallStage, fit);
  assert.ok(Math.abs(small.x - node.x) > Math.abs(right.x - node.x), 'a smaller stage moves farther per pixel');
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
